#!/usr/bin/env python3
"""The icons of the right-button menus that nobody drew for them: the faces of the kittens and the box a piece of
furniture is put away in. They are cut out of films that are there already.

    menu_kits.py [the folder with the frames as they were drawn]

Writes app/ui/menu-kit.webp: tabby, calico, ginger, tuxedo, the box, side by side, each as big as in menu.webp. The strips
in app/ui/sprites do for it; frames as they were drawn (art/staging, which is not in the repository) are a little sharper.
Needs Pillow.
"""
import json
import pathlib
import subprocess
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

UI = pathlib.Path(__file__).resolve().parents[1] / "app/ui"
DRAWN = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
SIDE, EDGE, FINE = 160, 5, 4  # a cell, what is left free round the picture, and how much larger everything is worked out
LINE = (74, 40, 30, 255)  # the brown line round the other icons
# The film, the frame, how large that was drawn, and the head in it: the middle and the reach of the round of its cheeks.
HEADS = {
    "tabbykit-loaf-flow": (11, (130, 112), (87, 47), (40.5, 30)),
    "calicokit-loaf-flow": (0, (134, 110), (91, 44), (40.5, 29)),
    "cheesekit-loaf-flow": (16, (128, 115), (84.5, 49), (40.5, 29)),
    "tuxedokit-loaf-flow": (24, (132, 111), (90, 46), (41, 28.5)),
}
BOX = ("cheese-box-flow", 36, (392, 225), [(231, 174), (254, 146), (279, 139.4), (292, 137), (360, 138), (392, 150), (392, 225), (253, 225), (253, 180), (234, 177)])


def moves():
    """What sprites/moves.js says about every strip."""
    js = f"global.window={{}};require('vm').runInThisContext(require('fs').readFileSync({json.dumps(str(UI / 'sprites/moves.js'))},'utf8'));console.log(JSON.stringify(window.MOVES))"
    return json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)


MOVES = moves()


def frame(name, nth, size):
    """One frame of a film, FINE times as large as it was drawn."""
    if DRAWN and (DRAWN / name).is_dir():
        im = Image.open(sorted((DRAWN / name).glob("*.png"))[nth]).convert("RGBA")
    else:
        m = MOVES[name]
        strip = Image.open(UI / f"sprites/{name}.webp").convert("RGBA")
        w, h = strip.width / m["cols"], strip.height / -(-m["n"] // m["cols"])
        x, y = nth % m["cols"] * w, nth // m["cols"] * h
        im = strip.crop((round(x), round(y), round(x + w), round(y + h)))
    return im.resize((size[0] * FINE, size[1] * FINE), Image.LANCZOS)


def within(im, mask):
    im.putalpha(ImageChops.multiply(im.getchannel("A"), mask.filter(ImageFilter.GaussianBlur(FINE * 0.6))))
    return im.crop(im.getchannel("A").point(lambda v: 255 * (v > 40)).getbbox())


def head(name):
    nth, size, (cx, cy), (rx, ry) = HEADS[name]
    im = frame(name, nth, size)
    mask = Image.new("L", im.size)
    draw = ImageDraw.Draw(mask)
    draw.rectangle([v * FINE for v in (cx - rx - 1, 0, size[0], cy)], fill=255)  # over the cheeks nothing but the ears is wider
    draw.ellipse([v * FINE for v in (cx - rx, cy - ry, cx + rx, cy + ry)], fill=255)
    return within(im, mask)


def box():
    name, nth, size, edge = BOX
    im = frame(name, nth, size)
    mask = Image.new("L", im.size)
    ImageDraw.Draw(mask).polygon([(x * FINE, y * FINE) for x, y in edge], fill=255)
    return within(im, mask)


def lined(im, wide):
    """The picture in a cell, with a brown line round it like the other icons have."""
    room = (SIDE - 2 * EDGE - 2 * wide) * FINE
    k = room / max(im.size)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    cell = Image.new("RGBA", (SIDE * FINE, SIDE * FINE))
    cell.paste(im, ((cell.width - im.width) // 2, (cell.height - im.height) // 2))
    solid = cell.getchannel("A").filter(ImageFilter.GaussianBlur(FINE)).point(lambda v: 255 * (v > 110))
    round_it = solid.filter(ImageFilter.MaxFilter(2 * round(wide * FINE) + 1)).filter(ImageFilter.GaussianBlur(FINE))
    out = Image.new("RGBA", cell.size, LINE[:3] + (0,))
    out.putalpha(round_it)
    out.alpha_composite(cell)
    return out.resize((SIDE, SIDE), Image.LANCZOS)


def boxed():
    """The box, open, and an arrow that goes down into it."""
    im = box()
    im = im.resize((130 * FINE, round(im.height * 130 * FINE / im.width)), Image.LANCZOS)
    tall = round(im.height + 46 * FINE)
    whole = Image.new("RGBA", (im.width, tall))
    whole.paste(im, (0, tall - im.height))
    cell = lined(whole, 2)
    arrow = Image.new("L", (SIDE * FINE, SIDE * FINE))
    draw = ImageDraw.Draw(arrow)
    x, top, tip = 84 * FINE, 9 * FINE, 74 * FINE
    draw.rounded_rectangle([x - 9 * FINE, top, x + 9 * FINE, tip - 20 * FINE], 5 * FINE, fill=255)
    draw.polygon([(x - 25 * FINE, tip - 28 * FINE), (x + 25 * FINE, tip - 28 * FINE), (x, tip)], fill=255)
    soft = arrow.filter(ImageFilter.GaussianBlur(2 * FINE)).point(lambda v: 255 * (v > 118))  # its corners are round
    edge = soft.filter(ImageFilter.MaxFilter(6 * FINE + 1))
    for shape, tone in ((edge, LINE), (soft, (232, 130, 52, 255))):
        layer = Image.new("RGBA", shape.size, tone[:3] + (0,))
        layer.putalpha(shape)
        cell.alpha_composite(layer.resize((SIDE, SIDE), Image.LANCZOS))
    return cell


cells = [lined(head(name), 2) for name in HEADS] + [boxed()]
sheet = Image.new("RGBA", (SIDE * len(cells), SIDE))
for i, cell in enumerate(cells):
    sheet.paste(cell, (i * SIDE, 0))
sheet.save(UI / "menu-kit.webp", quality=92, method=6)
print("menu-kit.webp", sheet.size, (UI / "menu-kit.webp").stat().st_size)
