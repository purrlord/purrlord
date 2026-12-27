#!/usr/bin/env python3
"""The icons of the right-button menus that nobody drew for them: the faces of the kittens and the box a piece of
furniture is put away in, cut out of pictures that are there already, the camera and the gear, which are drawn here, and the faces of the
coats that are dyed, as app/ui/dye.js dyes them.

    menu_kits.py [the folder with the art]

Writes app/ui/menu-kit.webp: tabby, calico, ginger, tuxedo, the box, the camera, the gear, and app/ui/menu-dyed.webp: black, gray, white,
and the same as kittens, side by side, each as big as in menu.webp. The kittens come from the sheets they were drawn on. Those are in the art, which is not in the repository: without it
their faces stay as they are.
Needs Pillow.
"""
import json
import math
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

UI = pathlib.Path(__file__).resolve().parents[1] / "app/ui"
ART = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
SIDE, EDGE, FINE = 160, 5, 4  # a cell, what is left free round the picture, and how much larger everything is worked out
LINE = (74, 40, 30, 255)  # the brown line round the other icons
# Where the head of a kitten is on its sheet (gpt/cat-kitten/<name>-poses2.png): the middle and the reach of the round of its
# cheeks, and by how many degrees it holds it askew.
HEADS = {
    "tabbykit": ((624, 252), (104, 66), 9),
    "calicokit": ((626, 190), (97, 66), 9),
    "cheesekit": ((605, 230), (101, 66), 9.5),
    "tuxedokit": ((612, 206), (100, 68), 8),
}
LOOKS = [(614.8, 212, 18, 17.5), (677, 204, 13, 16.5)]  # the eyes of the tuxedo there
FACE = 10  # the tuxedo in menu.webp
EYES = [(51.5, 87.5, 12.5, 11.5), (108.5, 87.5, 12.5, 11.5)]  # there: the middle of each and how far it reaches
RIM = 5  # pixels: so wide is the brown line round it, which is left as it is
BOX = ("cheese-box-flow", 36, (392, 225), [(231, 174), (254, 146), (279, 139.4), (292, 137), (360, 138), (392, 150), (392, 225), (253, 225), (253, 180), (234, 177)])


def moves():
    """What sprites/moves.js says about every strip."""
    js = f"global.window={{}};require('vm').runInThisContext(require('fs').readFileSync({json.dumps(str(UI / 'sprites/moves.js'))},'utf8'));console.log(JSON.stringify(window.MOVES))"
    return json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)


MOVES = moves()


def cut(name, nth, folder):
    """One frame out of a strip, or out of its keep."""
    m = MOVES[name]
    strip = Image.open(UI / f"{folder}/{name}.webp")
    w, h = strip.width / m["cols"], strip.height / -(-m["n"] // m["cols"])
    x, y = nth % m["cols"] * w, nth // m["cols"] * h
    return strip.crop((round(x), round(y), round(x + w), round(y + h)))


def frame(name, nth, size):
    """One frame of a film, FINE times as large as it was drawn."""
    if ART and (ART / "staging" / name).is_dir():
        im = Image.open(sorted((ART / "staging" / name).glob("*.png"))[nth]).convert("RGBA")
    else:
        im = cut(name, nth, "sprites").convert("RGBA")
    return im.resize((size[0] * FINE, size[1] * FINE), Image.LANCZOS)


def dyed(im, keep, coat, kit=False):
    """A picture of the tuxedo in another coat. `keep` says what is no fur, see keeps.py."""
    js = f"""
        const vm = require('vm'), fs = require('fs'), all = fs.readFileSync(0), n = {im.width * im.height};
        vm.runInThisContext(fs.readFileSync({json.dumps(str(UI / 'dye.js'))}, 'utf8'));
        const data = new Uint8ClampedArray(all.subarray(0, 4 * n));
        dyes(data, {im.width}, {im.height}, {{ ...DYES.{coat}, ...({json.dumps(kit)} && KITS.{coat}) }}, new Uint8Array(all.subarray(4 * n)));
        process.stdout.write(data);"""
    done = subprocess.run(["node", "-e", js], input=im.tobytes() + keep.convert("L").tobytes(), capture_output=True, check=True).stdout
    return Image.frombytes("RGBA", im.size, done)


def coats():
    """What dye.js can dye, in its order."""
    js = f"require('vm').runInThisContext(require('fs').readFileSync({json.dumps(str(UI / 'dye.js'))},'utf8')+';console.log(JSON.stringify(Object.keys(DYES)))')"
    return json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)


def face(coat):
    im = Image.open(UI / "menu.webp").convert("RGBA").crop((FACE * SIDE, 0, (FACE + 1) * SIDE, SIDE))
    a = np.asarray(im).astype(int)
    edge = np.asarray(im.getchannel("A").point(lambda v: 255 * (v > 128)).filter(ImageFilter.MinFilter(2 * RIM + 1))) == 0
    keep = Image.fromarray(np.where(edge & (a[..., :3].max(2) < 118), 255, 0).astype(np.uint8))
    for x, y, rx, ry in EYES:
        ImageDraw.Draw(keep).ellipse((x - rx, y - ry, x + rx, y + ry), fill=64)
    return dyed(im, keep, coat)


def within(im, mask):
    im.putalpha(ImageChops.multiply(im.getchannel("A"), mask.filter(ImageFilter.GaussianBlur(FINE * 0.6))))
    return im.crop(im.getchannel("A").point(lambda v: 255 * (v > 40)).getbbox())


def bare(im):
    """A picture without the magenta it was drawn on, and without what that left on its edge."""
    a = np.asarray(im.convert("RGB")).astype(float)
    much = np.clip((np.minimum(a[..., 0], a[..., 2]) - a[..., 1] - 12) / 150, 0, 1)[..., None]
    fur = np.clip((a - much * (255, 0, 255)) / np.maximum(1 - much, 0.05), 0, 255)
    return Image.fromarray(np.concatenate([fur, 255 * (1 - much)], 2).round().astype(np.uint8))


def head(name, coat=None):
    """The head of a kitten, held straight, FINE times as large as it will be."""
    (cx, cy), (rx, ry), askew = HEADS[name]
    im = bare(Image.open(ART / f"gpt/cat-kitten/{name}-poses2.png"))
    eyes = Image.new("L", im.size)
    for x, y, w, h in LOOKS if coat else []:
        ImageDraw.Draw(eyes).ellipse((x - w, y - h, x + w, y + h), fill=64)
    part = [round(v) for v in (cx - rx - 8, cy - 170, cx + rx + 8, cy + ry + 8)]
    k = (SIDE - 2 * EDGE - 4) / (2 * rx)
    size = [round(v * k) for v in (part[2] - part[0], part[3] - part[1])]
    im, eyes = [each.rotate(-askew, Image.BICUBIC, center=(cx, cy)).crop(part).resize(size, Image.LANCZOS) for each in (im, eyes)]
    if coat:
        im = dyed(im, eyes.point(lambda v: 64 * (v > 32)), coat, True)
    im = im.resize([v * FINE for v in size], Image.LANCZOS)
    mask = Image.new("L", im.size)
    draw = ImageDraw.Draw(mask)
    at = lambda *v: [(each - part[i % 2]) * k * FINE for i, each in enumerate(v)]
    draw.rectangle(at(cx - rx - 8, cy - 170, cx + rx + 8, cy), fill=255)  # over the cheeks nothing but the ears is wider
    draw.ellipse(at(cx - rx, cy - ry, cx + rx, cy + ry), fill=255)
    return within(im, mask)


def kept(name):
    """The pictures as they are."""
    im = Image.open(UI / name).convert("RGBA")
    return [im.crop((x, 0, x + SIDE, SIDE)) for x in range(0, im.width, SIDE)]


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


def shape(draw):
    """What draw draws, white on black and with soft edges, turned a little: nothing in the other icons stands quite straight."""
    im = Image.new("L", (SIDE * FINE, SIDE * FINE))
    draw(ImageDraw.Draw(im))
    return im.rotate(6, Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.5 * FINE)).point(lambda v: 255 * (v > 127)).filter(ImageFilter.GaussianBlur(FINE / 2))


def easel():
    """An empty cell, and what to paint on it with in the tones of the other icons."""
    cell = Image.new("RGBA", (SIDE * FINE, SIDE * FINE))
    grain = Image.effect_noise(cell.size, 60).filter(ImageFilter.GaussianBlur(1.2 * FINE)).point(lambda v: min(255, max(0, 128 + 5 * (v - 128))))
    oval = lambda x, y, r, s=None: lambda d: d.ellipse([v * FINE for v in (x - r, y - (s or r), x + r, y + (s or r))], fill=255)
    block = lambda x, y, w, h, r: lambda d: d.rounded_rectangle([v * FINE for v in (x, y, x + w, y + h)], r * FINE, fill=255)

    def lays(tone, mask, on=None):
        """One tone, lighter at the top left and darker at the bottom right, with some grain; and only on what is there of another."""
        if on:
            mask = ImageChops.multiply(mask, on)
        light = Image.linear_gradient("L").resize(cell.size).rotate(20, Image.BICUBIC, fillcolor=128)
        layer = Image.new("RGBA", cell.size, tone + (0,))
        for way, by, of in ((255, 0.16, light.point(lambda v: 255 - v)), (60, 0.22, light), (90, 0.10, grain)):
            layer = Image.composite(Image.blend(layer, Image.new("RGBA", cell.size, (way,) * 3 + (0,)), by), layer, of)
        layer.putalpha(mask)
        cell.alpha_composite(layer)

    def rims(mask, wide):
        """The brown line round a shape, and the shape itself still to be laid on it."""
        line = Image.new("RGBA", cell.size, LINE[:3] + (0,))
        line.putalpha(mask.filter(ImageFilter.MaxFilter(2 * round(wide * FINE) + 1)).filter(ImageFilter.GaussianBlur(FINE / 2)))
        cell.alpha_composite(line)
        return mask

    return cell, oval, block, lays, rims


def camera():
    """A camera with a paw on it."""
    cell, oval, block, lays, rims = easel()
    cream, dark, red, orange = (246, 230, 203), (92, 58, 44), (222, 76, 74), (232, 130, 52)
    lays(red, rims(shape(block(26, 32, 26, 18, 6)), 2.5))
    lays(cream, rims(shape(lambda d: d.polygon([(x * FINE, y * FINE) for x, y in ((56, 46), (64, 24), (106, 24), (114, 46))], fill=255)), 2.5))
    body = rims(shape(block(9, 42, 142, 92, 16)), 2.5)
    lays(cream, body)
    lays(LINE[:3], shape(block(0, 66, 160, 50, 0)), body)
    lays(orange, shape(block(0, 68.5, 160, 45, 0)), body)
    lays((255, 246, 222), rims(shape(block(119, 50, 20, 10, 4)), 2))
    lays(cream, rims(shape(oval(80, 90, 38)), 2.5))
    lays((74, 92, 118), rims(shape(oval(80, 90, 27)), 2.5))
    lays((52, 64, 88), shape(oval(80, 90, 19)))
    for x, y, r, s in ((80, 96, 10, 8.5), (68, 86, 4.4, 5.6), (76, 80, 4.4, 5.8), (85, 80, 4.4, 5.8), (92, 86, 4.4, 5.6)):
        lays((150, 196, 226), shape(oval(x, y, r, s)))
    lays((255, 255, 255), shape(oval(64, 76, 5, 4)))
    return cell.resize((SIDE, SIDE), Image.LANCZOS)


def gear():
    """A gear with a paw in the middle: the settings."""
    cell, oval, _, lays, rims = easel()

    def teeth(draw):
        draw.ellipse([v * FINE for v in (24, 24, 136, 136)], fill=255)
        for i in range(8):
            turn = math.radians(45 * i + 10)
            at = lambda out, side: ((80 + out * math.cos(turn) - side * math.sin(turn)) * FINE, (80 + out * math.sin(turn) + side * math.cos(turn)) * FINE)
            draw.polygon([at(48, -17), at(72, -11), at(72, 11), at(48, 17)], fill=255)

    lays((232, 130, 52), rims(shape(teeth), 2.5))
    lays((246, 230, 203), rims(shape(oval(80, 80, 37)), 2.5))
    for x, y, r, s in ((80, 89, 15, 12.5), (61, 77, 6, 8), (73, 66, 6, 8.5), (87, 66, 6, 8.5), (99, 77, 6, 8)):
        lays((92, 58, 44), shape(oval(x, y, r, s)))
    return cell.resize((SIDE, SIDE), Image.LANCZOS)


if __name__ == "__main__":
    cells = ([lined(head(name), 2) for name in HEADS] if ART else kept("menu-kit.webp")[:len(HEADS)]) + [boxed(), camera(), gear()]
    dyes = [face(coat) for coat in coats()]
    dyes += [lined(head("tuxedokit", coat), 2) for coat in coats()] if ART else kept("menu-dyed.webp")[len(dyes):]
    for name, each in [("menu-kit.webp", cells), ("menu-dyed.webp", dyes)]:
        sheet = Image.new("RGBA", (SIDE * len(each), SIDE))
        for i, cell in enumerate(each):
            sheet.paste(cell, (i * SIDE, 0))
        sheet.save(UI / name, quality=92, method=6)
        print(name, sheet.size, (UI / name).stat().st_size)
