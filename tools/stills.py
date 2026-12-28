#!/usr/bin/env python3
"""The cats in the app's own windows that hold still, cut out of the films of the strip.

    stills.py

Writes app/ui/stills, all of it see-through and with two pixels to a point. cats.webp has every cat there is, grown and as a
kitten, in each of POSES, and cats.js says where on it each of them is. The others are pictures of one cat: ONE of them alone, a
paw on the mug, and those that sit in a piece of furniture, each as large as the settings draw that piece and with whatever of it
is in front of the cat. In all of them the ground is at the bottom.
Needs Pillow.
"""
import json
import subprocess

from PIL import Image

from menu_kits import MOVES, UI, cut, dyed

OUT = UI / "stills"
COATS = ["tabby", "calico", "cheese", "tuxedo", "black", "gray", "white"]
FROM = "tuxedo"  # what the last three are dyed from
FAINT = 24  # of 255: a pixel that is no more there than this is not counted
GAP = 4  # pixels between two cats on a sheet

# What a grown one is cut from, and a kitten: a film and which frame of it. And how large, 1 being as on the strip.
POSES = {
    "sit": ("rump-flow", "rump-flow", 0.8),
    "sleep": ("sleep-flow", "sleep-flow", 0.8),
    "loaf": ("bread-flow", "loaf-flow", 0.7),
}
# The calico was drawn a tenth smaller in these than the others in theirs, head and body, and where they lie side by side one sees
# it. It is made up for here and not in the films: on the strip her loaf is as large as what she does before and after it.
LARGER = {"calico-sleep-flow": 1.1, "calico-bread-flow": 1.1}
ONE = {
    "sits": ("cheese-rump-flow", 0),
    "codes": ("tabby-code-flow", 0),
    "thinks": ("cheese-think-flow", 0),
    "rings": ("calico-bell-flow", 0),
    "kitten-codes": ("tabbykit-code-flow", 0),
    "sends": ("gray-think-flow", 10),  # with a paw at its chin
    "naps": ("calico-sleep-flow", 0),
    "kitten-naps": ("cheesekit-sleep-flow", 0),
}
MUG = ("shoves", "tabby-cup-flow", 29)  # the frame in which the paw is on it

# In the furniture: how large the settings draw all of it, `LARGE` there. The small bowl is cut as large as on the strip: they show
# it like that too, beside a grown cat.
BY, SMALL = 0.5, 1
SINK = 4  # points: so far a cat is in what it lies on, as in things.js
FINE = 2  # they are put together so many times as large


def props():
    """What sprites/moves.js says about the furniture."""
    js = f"global.window={{}};require('vm').runInThisContext(require('fs').readFileSync({json.dumps(str(UI / 'sprites/moves.js'))},'utf8'));console.log(JSON.stringify(window.PROPS))"
    return json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)


PROPS = props()


def picture(film, nth):
    """A frame of a film, in whatever coat."""
    coat, rest = film.split("-", 1)
    plain = coat.removesuffix("kit")
    if film in MOVES:
        return cut(film, nth, "sprites").convert("RGBA"), MOVES[film]
    name = f"{FROM}{coat[len(plain):]}-{rest}"
    return dyed(cut(name, nth, "sprites").convert("RGBA"), cut(name, nth, "keeps"), plain, plain != coat), MOVES[name]


def there(im):
    return im.getchannel("A").point(lambda v: 255 * (v > FAINT)).getbbox()


def still(film, nth=0, by=1):
    """The cat out of a frame, and how far its middle is right of the middle of the frame, in points as on the strip."""
    im, move = picture(film, nth)
    left, top, right, bottom = there(im)
    off = ((left + right) / 2 - im.width / 2) * move["w"] / im.width
    k = 2 * by * move["w"] / im.width
    im = im.crop((left, top, right, bottom))
    im = im.resize((2 * round(im.width * k / 2), 2 * round(im.height * k / 2)), Image.LANCZOS)
    aired = Image.new("RGBA", (im.width + 4, im.height + 2))  # with no air round it its edge is lost where it is drawn smaller. None under the paws
    aired.paste(im, (2, 2))
    return aired, round(off, 1)


def save(im, name):
    file = OUT / f"{name}.webp"
    im.save(file, quality=88, method=6)
    print(f"{name}.webp: {im.width / 2:g} x {im.height / 2:g} points, {file.stat().st_size / 1024:.0f} KB")


def cats():
    rows, at, top = [], {}, 0
    for pose, (grown, kitten, by) in POSES.items():
        left, row = 0, []
        for kit in (False, True):
            for coat in COATS:
                who = f"{coat}{'kit' if kit else ''}"
                film = f"{who}-{kitten if kit else grown}"
                im, off = still(film, 0, by * LARGER.get(film, 1))
                row.append((im, left))
                at[f"{pose}-{who}"] = [left // 2, top // 2, im.width // 2, im.height // 2, off]
                left += im.width + GAP
        rows.append((row, top))
        top += max(im.height for im, _ in row) + GAP
        top += top % 2
    sheet = Image.new("RGBA", (max(row[-1][1] + row[-1][0].width for row, _ in rows), top - GAP))
    for row, y in rows:
        for im, x in row:
            sheet.alpha_composite(im, (x, y))
    save(sheet, "cats")
    lines = "".join(f"  '{name}': {json.dumps(place)},\n" for name, place in at.items())
    (OUT / "cats.js").write_text(
        "/* Written by tools/stills.py: where each cat is on cats.webp, in points as it was cut: [left, top, wide, high], and how far its\n"
        "   middle is right of the middle of its film. `cut` is how large that was, 1 being as on the strip, but for those that are LARGER. */\n"
        f"window.STILLS = {{\n  sheet: [{sheet.width // 2}, {sheet.height // 2}],\n  cut: {json.dumps({pose: by for pose, (_, _, by) in POSES.items()})},\n{lines}}};\n",
        encoding="utf-8",
    )


def shoving(film, nth):
    """A cat with a paw on the mug, where cup.js has the mug in that frame."""
    move, mug = MOVES[film], PROPS["prop-cup"]
    w, h, side = 2 * move["w"], 2 * move["h"], 2 * mug["w"]
    whole = Image.new("RGBA", (w + side, h))
    whole.alpha_composite(cut(film, nth, "sprites").convert("RGBA").resize((w, h), Image.LANCZOS))
    sheet = Image.open(UI / "sprites/prop-cup.webp").convert("RGBA")
    full = sheet.crop((0, 0, sheet.width // mug["n"], sheet.height)).resize((side, side), Image.LANCZOS)
    whole.alpha_composite(full, (round(w / 2 + 2 * (move["tips"][nth] - 1.5 - mug["body"][0])), h - side))
    left, top, right, bottom = there(whole)
    return whole.crop((left - left % 2, top - top % 2, right + right % 2, bottom))


def within(by, wide, film, nth, x, up, front=None):
    """A cat in a piece of furniture `wide` points wide: its middle is `x` from the left of that and its paws `up` from the ground.
    `front` is what of the piece is in front of it: the picture, and [left, bottom, wide, high] in that."""
    k = 2 * by * FINE
    im, move = picture(film, nth)
    im.paste((0, 0, 0, 0), (0, 0, im.width, 2))  # the frame over it may show in there
    im = im.resize((round(move["w"] * k), round(move["h"] * k)), Image.LANCZOS)
    whole = Image.new("RGBA", (FINE * round(2 * wide * by), round((up + move["h"]) * k)))
    whole.alpha_composite(im, (round((x - move["w"] / 2) * k), 0))
    if front:
        name, (left, bottom, w, h) = front
        prop = PROPS[name]
        veil = Image.open(UI / f"sprites/{name}.webp").convert("RGBA").resize((round(prop["w"] * k), round(prop["h"] * k)), Image.LANCZOS)
        box = [round(v * k) for v in (max(0, left), prop["h"] - bottom - h, min(prop["w"], left + w), prop["h"] - bottom)]
        part = Image.new("RGBA", whole.size)
        part.alpha_composite(veil.crop(box), (box[0], box[1] + whole.height - veil.height))
        near = whole.getchannel("A").point(lambda v: 255 * (v > 8))  # only where the cat is: the rest is there already
        whole.alpha_composite(Image.composite(part, Image.new("RGBA", whole.size), near))
    top = there(whole)[1] // (2 * FINE) * 2 * FINE  # in whole points
    whole = whole.crop((0, top, whole.width, whole.height + -(whole.height - top) % (2 * FINE)))
    return whole.resize((whole.width // FINE, whole.height // FINE), Image.LANCZOS)


def tower(name, film, perch):
    x, up, wide, *sort = PROPS[name]["perches"][perch]
    front = ("prop-tower-front", (x - wide * 0.7, up - 24, wide * 1.4, 52)) if sort and sort[0] != "flat" else None
    return within(BY, PROPS[name]["w"], film, 0, x, up - SINK, front)


def furniture():
    ring, stand = PROPS["prop-wheel-ring"], PROPS["prop-wheel-stand"]
    save(tower("prop-tower", "calico-sleep-flow", 5), "in-tower-new")
    save(tower("prop-tower-old", "calico-loaf-flow", 1), "in-tower-old")
    save(within(BY, ring["w"], "tabby-trot-flow", 15, ring["w"] / 2, stand["hub"][1] - ring["hub"][1] + ring["run"] - SINK), "in-wheel")
    # A bowl and who is in it are one picture. How far the bowl is right of the middle of that was measured.
    save(within(BY, PROPS["prop-bowl"]["w"], "cheese-bowl-flow", 0, PROPS["prop-bowl"]["w"] / 2 - 38, 0), "in-bowl")
    save(within(SMALL, PROPS["prop-bowl-small"]["w"], "tabbykit-bowl-flow", 0, PROPS["prop-bowl-small"]["w"] / 2 - 23.7, 0), "in-basin")


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    cats()
    for name, of in ONE.items():
        save(still(*of)[0], name)
    save(shoving(*MUG[1:]), MUG[0])
    furniture()
