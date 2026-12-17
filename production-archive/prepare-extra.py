"""Build the G4 add-on motion atlases without rebuilding or editing G1.

Requires Python 3.12+, Pillow, NumPy and imageio-ffmpeg. Offline only.
See extra-motion.definitions.md for extraction, alignment and metadata contracts.
"""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw


ARCHIVE = Path(__file__).resolve().parent
ROOT = ARCHIVE.parent
SOURCE_SIZE = (720, 720)
SOURCE_FPS = 12
WIDTH, HEIGHT = 672, 434
MAX_ATLAS_SIDE = 4096
MAX_COLS, MAX_ROWS = MAX_ATLAS_SIDE // WIDTH, MAX_ATLAS_SIDE // HEIGHT
MAX_FRAMES = MAX_COLS * MAX_ROWS
# These are the source-space G1 registration points, before padding/crop/resize.
ACTORS = {"guan": (287, 595, 0.72), "lu": (276, 598, 0.76)}
ACTIONS = ("walk", "kick", "shoulder", "swing", "grab", "spin", "burst")
FRAME_PNG = re.compile(r"frame-\d{4,}\.png\Z")
CLIP_STEM = re.compile(rf"(?:{'|'.join(ACTORS)})-(?:{'|'.join(ACTIONS)})(?:-[1-9][0-9]*)?\Z")


@dataclass(frozen=True)
class Frame:
    source: int
    dx: int
    dy: int
    duration: float


@dataclass(frozen=True)
class Action:
    actor: str
    name: str
    clip: str
    frames: list[Frame]
    fps: float
    loop: bool
    events: list[dict]
    source_scale: float = 1.0

    @property
    def id(self) -> str:
        return f"{self.actor}-{self.name}"

    @property
    def evidence_id(self) -> str:
        stem = Path(self.clip).stem
        # Preserve both canonical and numbered retry evidence when selecting
        # a retry as the source. An arbitrary override still uses action ID.
        return stem if stem.startswith(self.id + "-") and CLIP_STEM.fullmatch(stem) else self.id


def json_text(data: dict) -> str:
    return json.dumps(data, indent=2, allow_nan=False) + "\n"


def as_object(value, where: str, required=(), optional=()) -> dict:
    if not isinstance(value, dict):
        raise ValueError(f"{where} must be an object")
    missing = set(required) - value.keys()
    unknown = value.keys() - set(required) - set(optional)
    if missing or unknown:
        raise ValueError(f"{where}: missing {sorted(missing)}; unknown {sorted(unknown)}")
    return value


def integer(value, where: str) -> int:
    if type(value) is not int:
        raise ValueError(f"{where} must be an integer")
    return value


def positive_number(value, where: str) -> float:
    if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
        raise ValueError(f"{where} must be a finite positive number")
    return value


def clip_name(value) -> str:
    # Constrain names to MP4 files in the archive, not arbitrary paths or URLs.
    if not isinstance(value, str) or not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._-]*\.mp4", value):
        raise ValueError(f"Invalid clip filename: {value!r}; expected a local .mp4 basename")
    return value


def load_actions(path: Path) -> list[Action]:
    data = as_object(json.loads(path.read_text(encoding="utf-8-sig")), "definitions", ("actors",), ("schemaVersion",))
    if integer(data.get("schemaVersion", 1), "schemaVersion") != 1:
        raise ValueError("Only definitions schemaVersion 1 is supported")
    actors = as_object(data["actors"], "actors", optional=ACTORS)
    if not actors:
        raise ValueError("At least one actor is required")
    result = []
    for actor in ACTORS:
        if actor not in actors:
            continue
        body_x, ground_y, _ = ACTORS[actor]
        entries = as_object(actors[actor], actor, ("actions",))["actions"]
        entries = as_object(entries, f"{actor}.actions", optional=ACTIONS)
        if not entries:
            raise ValueError(f"{actor}: At least one action is required")
        for name in ACTIONS:
            if name not in entries:
                continue
            where = f"{actor}.{name}"
            action = as_object(entries[name], where, ("frames",),
                               ("clip", "fps", "loop", "events", "dx", "dy", "sourceScale"))
            fps = positive_number(action.get("fps", SOURCE_FPS), f"{where}.fps")
            scale = positive_number(action.get("sourceScale", 1), f"{where}.sourceScale")
            if not 0.25 <= scale <= 2:
                raise ValueError(f"{where}.sourceScale must be between 0.25 and 2")
            scale = round(SOURCE_SIZE[0] * scale) / SOURCE_SIZE[0]
            loop = action.get("loop", False)
            if type(loop) is not bool:
                raise ValueError(f"{where}.loop must be true or false")
            base_dx = integer(action.get("dx", 0), f"{where}.dx")
            base_dy = integer(action.get("dy", 0), f"{where}.dy")
            selected = action["frames"]
            if not isinstance(selected, list) or not selected:
                raise ValueError(f"{where}.frames must be a non-empty array")
            frames = []
            for i, item in enumerate(selected):
                at = f"{where}.frames[{i}]"
                if type(item) is int:
                    item = {"source": item}
                item = as_object(item, at, ("source",), ("dx", "dy", "anchorX", "anchorY", "durationMs"))
                source = integer(item["source"], f"{at}.source")
                if source < 1:
                    raise ValueError(f"{at}.source is a 1-based frame number")
                dx = base_dx + integer(item.get("dx", 0), f"{at}.dx")
                dy = base_dy + integer(item.get("dy", 0), f"{at}.dy")
                if "anchorX" in item:
                    dx += round((body_x - integer(item["anchorX"], f"{at}.anchorX")) * scale)
                if "anchorY" in item:
                    dy += round((ground_y - integer(item["anchorY"], f"{at}.anchorY")) * scale)
                duration = positive_number(item.get("durationMs", 1000 / fps), f"{at}.durationMs")
                frames.append(Frame(source, dx, dy, duration))
            events = action.get("events", [])
            if not isinstance(events, list):
                raise ValueError(f"{where}.events must be an array")
            for i, event in enumerate(events):
                at = f"{where}.events[{i}]"
                event = as_object(event, at, ("kind", "frame"))
                if not isinstance(event["kind"], str) or not event["kind"].strip():
                    raise ValueError(f"{at}.kind must be a non-empty string")
                if not 0 <= integer(event["frame"], f"{at}.frame") < len(frames):
                    raise ValueError(f"{at}.frame must be a zero-based selected-frame index")
            result.append(Action(actor, name, clip_name(action.get("clip", f"{actor}-{name}.mp4")),
                                 frames, fps, loop, sorted(events, key=lambda event: event["frame"]), scale))
    return result


def frame_path(folder: Path, i: int) -> Path:
    return folder / f"frame-{i:04d}.png"


def make_sheet(folder: Path, count: int, destination: Path) -> None:
    thumb, band, columns = 150, 19, 8
    rows = (count + columns - 1) // columns
    canvas = Image.new("RGB", (columns * thumb, rows * (thumb + band)), "#182422")
    draw = ImageDraw.Draw(canvas)
    for i in range(1, count + 1):
        x = (i - 1) % columns * thumb
        y = (i - 1) // columns * (thumb + band)
        with Image.open(frame_path(folder, i)) as raw:
            canvas.paste(raw.resize((thumb, thumb), Image.Resampling.LANCZOS), (x, y))
        draw.text((x + 4, y + thumb + 2), f"{i:02d}   {(i - 1) / SOURCE_FPS:.3f}s", fill="white")
    destination.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(destination, quality=91)


def extract(clip: Path, folder: Path, sheet: Path) -> dict:
    if not clip.is_file():
        raise ValueError(f"Source clip not found: {clip}")
    with clip.open("rb") as source:
        checksum = hashlib.file_digest(source, "sha256").hexdigest()
    if folder.exists() and not folder.is_dir():
        raise ValueError(f"Decoded frame destination is not a directory: {folder}")
    folder.mkdir(parents=True, exist_ok=True)
    stamp = folder / "source.json"
    signature = {"clip": clip.name, "sha256": checksum, "decoderVersion": 1,
                 "frameSize": list(SOURCE_SIZE), "fps": SOURCE_FPS}
    original_frames = {p.name for p in folder.iterdir() if p.is_file() and FRAME_PNG.fullmatch(p.name)}
    try:
        cached = json.loads(stamp.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        cached = None
    if isinstance(cached, dict):
        count = cached.get("frameCount")
        if (all(cached.get(k) == v for k, v in signature.items()) and type(count) is int and count > 0
                and original_frames == {frame_path(folder, i).name for i in range(1, count + 1)}):
            # Always remake the sheet so a custom --sheets-dir cannot return stale evidence.
            make_sheet(folder, count, sheet)
            print(f"{clip.name}: reused {count} numbered frames at {SOURCE_FPS} fps -> {sheet}", flush=True)
            return cached
    with tempfile.TemporaryDirectory(prefix="decode-", dir=folder) as tmp:
        temporary = Path(tmp)
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-hide_banner", "-loglevel", "error", "-y",
                        "-i", str(clip), "-map", "0:v:0", "-vf", f"fps={SOURCE_FPS}",
                        "-pix_fmt", "rgb24", str(temporary / "frame-%04d.png")], check=True)
        incoming = sorted(p for p in temporary.iterdir() if FRAME_PNG.fullmatch(p.name))
        count = len(incoming)
        if not count or {p.name for p in incoming} != {frame_path(temporary, i).name for i in range(1, count + 1)}:
            raise ValueError(f"Non-contiguous or empty FFmpeg decode: {clip}")
        for path in incoming:
            with Image.open(path) as raw:
                if raw.size != SOURCE_SIZE:
                    raise ValueError(f"{clip} must decode to 720x720, got {raw.width}x{raw.height}")
        for path in incoming:
            path.replace(folder / path.name)
        for name in original_frames - {p.name for p in incoming}:
            # Only evidence PNGs matching our decoder names can be stale.
            stale = folder / name
            if stale.resolve().parent == folder.resolve():
                stale.unlink()
        signature["frameCount"] = count
        temp_stamp = temporary / "source.json"
        temp_stamp.write_text(json_text(signature), encoding="utf-8")
        temp_stamp.replace(stamp)
    make_sheet(folder, count, sheet)
    print(f"{clip.name}: decoded {count} numbered frames at {SOURCE_FPS} fps -> {sheet}", flush=True)
    return signature


def keyed(path: Path) -> Image.Image:
    with Image.open(path) as raw:
        pixels = np.asarray(raw.convert("RGB"), dtype=np.float32)
    r, g, b = pixels.transpose(2, 0, 1)
    cyan = np.minimum(g, b) - r
    alpha = 1 - np.clip((cyan - 24) / 74, 0, 1) * np.clip((np.minimum(g, b) - 63) / 60, 0, 1)
    alpha[alpha < .055] = 0
    spill = np.maximum(0, cyan - 8) * .93
    pixels[:, :, 1] = g - spill
    pixels[:, :, 2] = b - spill
    pixels[alpha == 0] = 0
    return Image.fromarray(np.dstack((pixels.clip(0, 255), alpha * 255)).astype(np.uint8))


def cut(folder: Path, frame: Frame, actor: str, scale: float) -> tuple[Image.Image, list[str]]:
    image = keyed(frame_path(folder, frame.source))
    warnings = []
    bounds = image.getchannel("A").point([0] * 200 + [255] * 56).getbbox()
    if bounds is None:
        raise ValueError(f"No opaque silhouette: {frame_path(folder, frame.source)}")
    left, top, right, bottom = bounds
    if left == 0 or top == 0 or right == 720 or bottom == 720:
        warnings.append("source-edge")
    # Same physical crop as G1. An optional resize pivots around the actor's
    # G1 registration point; offsets are in pixels after this source resize.
    body_x, ground_y, _ = ACTORS[actor]
    if scale != 1:
        side = round(SOURCE_SIZE[0] * scale)
        image = image.resize((side, side), Image.Resampling.LANCZOS)
        scale = side / SOURCE_SIZE[0]
        left, top = math.floor(left * scale), math.floor(top * scale)
        right, bottom = math.ceil(right * scale), math.ceil(bottom * scale)
    x = 32 + round(body_x * (1 - scale)) + frame.dx
    y = -45 + round(ground_y * (1 - scale)) + frame.dy
    if left + x < 0 or top + y < 0 or right + x > 896 or bottom + y > 578:
        warnings.append("canvas-edge")
    canvas = Image.new("RGBA", (896, 578))
    canvas.paste(image, (x, y))
    return canvas.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS), warnings


def atlas_groups(actor: str, actions: list[Action]) -> list[tuple[str, list[tuple[Action, int]]]]:
    if sum(len(a.frames) for a in actions) <= MAX_FRAMES:
        return [(f"{actor}-extra", [(a, i) for a in actions for i in range(len(a.frames))])]
    groups = []
    for action in actions:
        count = len(action.frames)
        for start in range(0, count, MAX_FRAMES):
            suffix = f"-{start // MAX_FRAMES + 1:02d}" if count > MAX_FRAMES else ""
            groups.append((f"{actor}-extra-{action.name}{suffix}",
                           [(action, i) for i in range(start, min(count, start + MAX_FRAMES))]))
    return groups


def build(actions: list[Action], clips: Path, sources: Path, sheets: Path, output: Path) -> None:
    extracts = {}
    for action in actions:
        folder = sources / action.evidence_id
        source = extract(clips / action.clip, folder, sheets / f"{action.evidence_id}-source.jpg")
        for frame in action.frames:
            if frame.source > source["frameCount"]:
                raise ValueError(f"{action.id}: selected source frame {frame.source} is outside 1–{source['frameCount']}")
        extracts[action.id] = source
    output.mkdir(parents=True, exist_ok=True)
    metadata = {"schemaVersion": 1, "sourceFps": SOURCE_FPS, "atlases": {}, "actors": {}}
    with tempfile.TemporaryDirectory(prefix="extra-stage-", dir=output) as stage:
        stage = Path(stage)
        for actor, (body_x, ground_y, scale) in ACTORS.items():
            entries = [a for a in actions if a.actor == actor]
            if not entries:
                continue
            actor_meta = {"width": WIDTH, "height": HEIGHT,
                          "originX": round((body_x + 32) * WIDTH / 896, 2),
                          "originY": round((ground_y - 45) * HEIGHT / 578, 2),
                          "displayScale": scale, "actions": {}}
            metadata["actors"][actor] = actor_meta
            for action in entries:
                actor_meta["actions"][action.name] = {
                    "source": extracts[action.id], "sourceScale": action.source_scale,
                    "fps": action.fps, "loop": action.loop,
                    "frames": [], "timing": [], "events": action.events, "atlasKeys": [],
                }
            for name, selection in atlas_groups(actor, entries):
                columns = min(MAX_COLS, len(selection))
                rows = (len(selection) + columns - 1) // columns
                size = (columns * WIDTH, rows * HEIGHT)
                packed = Image.new("RGBA", size)
                descriptors = {}
                for n, (action, index) in enumerate(selection):
                    frame = action.frames[index]
                    item = actor_meta["actions"][action.name]
                    fname = f"{action.name}-{index:02d}"
                    image, warnings = cut(sources / action.evidence_id, frame, actor, action.source_scale)
                    x, y = n % columns * WIDTH, n // columns * HEIGHT
                    packed.paste(image, (x, y))
                    descriptors[fname] = {
                        "frame": {"x": x, "y": y, "w": WIDTH, "h": HEIGHT},
                        "rotated": False, "trimmed": False,
                        "sourceSize": {"w": WIDTH, "h": HEIGHT},
                        "spriteSourceSize": {"x": 0, "y": 0, "w": WIDTH, "h": HEIGHT},
                    }
                    item["frames"].append(fname)
                    if name not in item["atlasKeys"]:
                        item["atlasKeys"].append(name)
                    timing = {"frame": fname, "atlas": name, "sourceFrame": frame.source,
                              "durationMs": frame.duration, "dx": frame.dx, "dy": frame.dy}
                    if warnings:
                        timing["warnings"] = warnings
                        print(f"Review {action.id} source {frame.source}: {', '.join(warnings)}", file=sys.stderr)
                    item["timing"].append(timing)
                webp, atlas_json = f"{name}.webp", f"{name}.json"
                packed.save(stage / webp, quality=90, method=6, exact=True)
                metadata["atlases"][name] = {"image": webp, "json": atlas_json}
                (stage / atlas_json).write_text(json_text({"frames": descriptors, "meta": {
                    "image": webp, "format": "RGBA8888", "size": {"w": size[0], "h": size[1]}, "scale": "1",
                }}), encoding="utf-8")
                print(f"{name}: {len(selection)} frames, {size[0]}x{size[1]}", flush=True)
        index = stage / "motion-extra.json"
        index.write_text(json_text(metadata), encoding="utf-8")
        for src in stage.iterdir():
            if src != index:
                os.replace(src, output / src.name)
        os.replace(index, output / index.name)
    print(f"Wrote {output / 'motion-extra.json'}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("definitions", type=Path, nargs="?", help="Schema v1 action definitions JSON")
    parser.add_argument("--extract", nargs="+", metavar="ACTOR-ACTION[-RETRY]",
                        help="Only decode named archive clips and write numbered sheets (no .mp4 suffix)")
    parser.add_argument("--clips-dir", type=Path, default=ARCHIVE / "clips")
    parser.add_argument("--frames-dir", type=Path, default=ROOT / "artifacts" / "g4-source")
    parser.add_argument("--sheets-dir", type=Path, default=ARCHIVE / "reference")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "public" / "art")
    args = parser.parse_args()
    if (args.definitions is None) == (args.extract is None):
        parser.error("Provide either definitions.json or --extract, not both")
    try:
        if args.extract:
            for name in args.extract:
                if not CLIP_STEM.fullmatch(name):
                    raise ValueError(f"Invalid --extract basename: {name!r}; expected ACTOR-ACTION[-RETRY]")
            for name in dict.fromkeys(args.extract):
                extract(args.clips_dir / f"{name}.mp4", args.frames_dir / name,
                        args.sheets_dir / f"{name}-source.jpg")
        else:
            build(load_actions(args.definitions), args.clips_dir, args.frames_dir, args.sheets_dir, args.output_dir)
    except (OSError, ValueError, OverflowError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"prepare-extra: {error}\n")


if __name__ == "__main__":
    main()
