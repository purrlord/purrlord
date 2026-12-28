#!/usr/bin/env python3
"""The films of the cat in front, in the window with your cats, with more pixels than they have for the strip:
app/ui/large/<move>.webp. Needs Pillow and numpy.

  large.py [--art FOLDER] [COAT or MOVE ...]    for all it does there, or for these coats or these moves

There a cat is larger than on the strip, and on a screen with two pixels to the point its films were drawn up to almost twice
as large as they are: the fur was soft and the edges had steps, right below a row of cats that were sharp. These are cut from
the same frames of art/staging with two pixels to the point, which is as many as those have. Everything else is as in the
strip, the frames in their places and the colour of the fur, so what moves.js says of the strip goes for them too, and the
coats that are dyed are dyed from these as from those. What they are is said once, in SHOWS in app/ui/stage.js.

The app is mostly pictures, so they are packed as tightly as can be without anybody seeing it at the size they are shown.
"""
import io
import itertools
import pathlib
import re
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

import app_sprites
import fur

UI = pathlib.Path(__file__).resolve().parents[1] / "app/ui"
STAGE = (UI / "stage.js").read_text(encoding="utf-8")
SHARP = 2  # pixels to the point
# From here on a cat in front is about as near to its drawing as those of the row above are to theirs. The others have 28: a
# kitten is drawn larger still, and on what is dyed from the dark fur of the tuxedo all that the packer does shows more. Between
# the stripes of a tabby it makes patches of pink and green with less than 32.
QUALITY = {"calico": 20, "cheese": 20, "tabby": 32, "tabbykit": 32}
LIGHT = np.array([.299, .587, .114], np.float32)


def shown(moves):
    """All that a cat in front does: what SHOWS has for each nature, a grown one and a kitten of every coat with pictures of
    its own, and what follows on it."""
    line = re.search(r"const SHOWS = .*", STAGE)[0]
    for coat in fur.FUR:
        for two in re.findall(r"\['(\w+)', '(\w+)'\]", line):
            name = f"{coat}-{two[coat.endswith('kit')]}-flow"
            while name:
                yield name
                name = moves[name].get("then")


def rows(frames, w, h, cols, left):
    """The frames in a strip, as band() stands them there."""
    strip = Image.new("RGBA", (w * cols, h * -(-len(frames) // cols)), (0, 0, 0, 0))
    for i, im in enumerate(frames):
        strip.paste(im, (i % cols * w + left, i // cols * h + h - im.height))
    return strip


def film(name, move, handed):
    """The strip of a film, with SHARP pixels to the point."""
    small, info = handed[name]
    size = app_sprites.DRAWN[info["like"]][0] if info.get("like") in app_sprites.DRAWN else info["size"]
    by = app_sprites.SHOWN * SHARP / size
    w, h, cols, px = (move[each] for each in ("w", "h", "cols", "px"))
    frames = []
    for i in range(len(small)):
        im = Image.open(app_sprites.STAGING / name / f"{i:02d}.png").convert("RGBA")
        if by != 1:
            im = im.resize((round(im.width * by), round(im.height * by)), Image.LANCZOS)
        frames.append(app_sprites.down(im, round(info["sinks"][i] * SHARP)) if info.get("sinks") else im)
    left = (round(w * px) - small[0].width) // 2  # band() put it on a whole pixel there, and the eyes in its keep are where that is
    strip = rows(frames, w * SHARP, h * SHARP, cols, round(left / px * SHARP))
    gauge = app_sprites.dry(name, handed) or rows(small, round(w * px), round(h * px), cols, left)  # its fur is moved by as much as in the small one
    return app_sprites.clean(fur.even(strip, name, w * SHARP, h * SHARP, cols, gauge)[0])


def stays(name, move, shape):
    """Where in the strip the frames are in which the cat is still for a quarter of a second or longer. Some are there for four."""
    order = move["order"]
    held = {frame for frame, run in itertools.groupby(order) if len(list(run)) > 5}
    calm = re.search(rf"const CALM = .*\b{name.split('-')[1]}: (\d+)", STAGE)  # and is all that is shown where nothing is to move
    w, h, cols = move["w"] * SHARP, move["h"] * SHARP, move["cols"]
    out = np.zeros(shape, bool)
    for frame in held | {order[0], order[-1], move.get("stay", 0), int(calm[1]) if calm else 0}:
        out[frame // cols * h:(frame // cols + 1) * h, frame % cols * w:(frame % cols + 1) * w] = True
    return out


def outlined(strip, still):
    """The strip with four steps in its outline from nothing to all, and sixteen in the frames that stay. In those one saw the
    four, on the soft ears of a kitten above all. In the others nobody does, and they are a third of what the outlines weighed."""
    there = np.asarray(strip).copy()
    alpha = there[..., 3] / 17
    there[..., 3] = np.where(still, np.round(alpha) * 17, np.round(alpha / 5) * 85)
    return Image.fromarray(there, "RGBA")


def edged(strip):
    """The strip with no colour in those of its two outermost pixels that are greener or bluer than they are red. No fur is,
    but since the cat was cut out there are such specks in its outline. In a frame nobody sees them; the packer made a green
    shadow of some on a pale leg, many pixels wide."""
    there = np.asarray(strip).astype(np.float32)
    rim = np.asarray(strip.getchannel("A").filter(ImageFilter.MinFilter(5))) < 128
    much = fur.ramp(there[..., 1:3].max(-1) - there[..., 0], 0, 12) * rim
    there[..., :3] += ((there[..., :3] * LIGHT).sum(-1, keepdims=True) - there[..., :3]) * much[..., None]
    return picture(there)


def picture(there):
    return Image.fromarray(np.clip(np.round(there), 0, 255).astype(np.uint8), "RGBA")


def packed(strip, quality, outline=100):
    """`outline` is 0 where nobody looks at it: it takes ten times as long as the colours, which are the same with any."""
    out = io.BytesIO()
    strip.save(out, "WEBP", quality=quality, alpha_quality=outline, method=6)
    return out.getvalue()


def unpacked(data):
    return Image.open(io.BytesIO(data)).convert("RGBA")


def over(there, part):
    """The mean of each area of 8 by 8 pixels, in which every pixel counts for as much as `part` says."""
    high, wide = part.shape[:2]
    areas = lambda a: np.add.reduceat(np.add.reduceat(a, range(0, high, 8), 0), range(0, wide, 8), 1)
    mean = areas(there * part) / np.maximum(areas(part), 1)
    return np.repeat(np.repeat(mean, 8, 0), 8, 1)[:high, :wide]


def soft(there):
    """Every pixel mixed with those round it, about as far as an eye does that."""
    for axis in (0, 1):
        there = sum(part * np.roll(there, by, axis) for by, part in zip(range(-2, 3), (.0625, .25, .375, .25, .0625)))
    return there


def filled(strip, quality, still):
    """The strip with more of what the packer takes away from it. That is fine fur, and the colour of what is small: a white
    kitten had a gray nose, the tuxedo gray eyes, and a kitten that sits there for four seconds had less fur than in the film
    of the strip. So it packs the strip a few times before, and each time puts some of what is missing then on top. The colour
    is put right over areas, because pixel by pixel it comes out as specks of other colours. The light is put right softly,
    because pixel by pixel it comes out as grain, and the coats that are dyed from it had black crumbs in their fur. In the
    frames that go by it is half as much: with none of it dark fur is flat while the cat moves, with all of it the fur crawls."""
    said = np.asarray(strip).astype(np.float32)
    on = (said[..., 3:] > 200).astype(np.float32)
    r, g, b = np.moveaxis(said[..., :3], -1, 0)
    pink = fur.ramp(r - g, 12, 28) * fur.ramp(b - g, -28, -12)  # what is as red and has less blue is orange fur
    eyes = fur.ramp(g - b - 1.2 * np.maximum(r - g, 0), 12, 26)
    small = np.maximum(pink, eyes)[..., None] * on
    much = np.where(still[..., None], on, on / 2) / np.maximum(soft(on), .05)  # at the outline there is less round a pixel
    given = said.copy()
    for step in (.7, .35, .17, .09):
        gone = (said - np.asarray(unpacked(packed(picture(given), quality, 0))))[..., :3]
        light = (gone * LIGHT).sum(-1, keepdims=True)
        given[..., :3] += step * (soft(light * on) * much + sum(part * over(gone - light, part) for part in (small, on - small)))
    return picture(given)


def far(film, strip):
    """How far a film is from the strip as it was drawn, inside the cat and for somebody who does not look closely."""
    on = np.asarray(strip.getchannel("A").filter(ImageFilter.MinFilter(5))) > 250
    off = (np.asarray(film).astype(np.float32) - np.asarray(strip))[..., :3] * on[..., None]
    return np.sqrt((soft(soft(off))[on] ** 2).mean())


def made(name, moves, staging):
    app_sprites.STAGING = staging
    first = name.replace("-end", "")
    handed = app_sprites.staged([first, f"{first}-end"])
    if name not in handed:
        return None
    strip = edged(film(name, moves[name], handed))
    still = stays(name, moves[name], strip.size[::-1])
    strip = outlined(strip, still)
    # Some films of the strip are packed so lightly that they would be nearer to the drawing than these, though softer. None is to
    # look worse for it on any screen.
    most = far(Image.open(UI / f"sprites/{name}.webp").convert("RGBA").resize(strip.size, Image.BILINEAR), strip)
    quality = QUALITY.get(name.split("-")[0], 28)
    while far(unpacked(packed(full := filled(strip, quality, still), quality, 0)), strip) > most:
        quality += 4
    file = UI / f"large/{name}.webp"
    file.write_bytes(packed(full, quality))
    return *strip.size, quality, file.stat().st_size


def main(args):
    staging = app_sprites.STAGING
    if "--art" in args:
        at = args.index("--art")
        staging = pathlib.Path(args[at + 1]) / "staging"
        args = args[:at] + args[at + 2:]
    moves = app_sprites.known()[-1]
    names = [name for name in shown(moves) if not args or name in args or name.split("-")[0] in args]
    if not names:
        sys.exit("nothing was written: no cat in front does that")
    if lost := [name for name in names if not (staging / name / "move.json").is_file()]:
        sys.exit(f"nothing was written: the frames of {lost[0]} are not in {staging}. Say with --art where they are.")
    (UI / "large").mkdir(exist_ok=True)
    whole = 0
    with ProcessPoolExecutor(4) as pool:
        for name, is_ in zip(names, pool.map(made, names, [moves] * len(names), [staging] * len(names))):
            if not is_:
                sys.exit(f"{name} was not written")
            w, h, quality, size = is_
            whole += size
            print(f"{name}: {w}x{h}, quality {quality}, {size // 1024} KB, {w * h * 4 / 1e6:.1f} MB read")
    print(f"{whole / 1e6:.2f} MB")


if __name__ == "__main__":
    main(sys.argv[1:])
