#!/usr/bin/env python3
"""The cats in the app's own windows, small and holding still: every coat, grown and as a kitten, sitting and asleep.

    portraits.py

Writes app/ui/portraits.webp out of the strips of the app. From left to right the coats in the order of `COATS`, grown and
then the same as kittens; above they sit and below they sleep. A kitten is as small beside a grown cat as it is on the strip,
and all of them have the ground at the bottom of the cell.
Needs Pillow.
"""
from PIL import Image

from menu_kits import MOVES, UI, cut, dyed

COATS = ["tabby", "calico", "cheese", "tuxedo", "black", "gray", "white"]
FROM = "tuxedo"  # what the last three are dyed from
POSES = [("rump-flow", 0), ("sleep-flow", 0)]
CELL = (144, 112)  # pixels, two for a point
GAP = 8  # between the two rows, or the feet of the upper one show over the lower when the picture is drawn small
BY = 0.45  # of the size on the strip


def cat(coat, kit, part, nth):
    own = f"{coat}{'kit' if kit else ''}-{part}"
    name = own if own in MOVES else f"{FROM}{'kit' if kit else ''}-{part}"
    im = cut(name, nth, "sprites").convert("RGBA")
    if name != own:
        im = dyed(im, cut(name, nth, "keeps"), coat, kit)
    k = 2 * BY * MOVES[name]["w"] / im.width
    im = im.crop(im.getchannel("A").point(lambda v: 255 * (v > 24)).getbbox())
    return im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)


sheet = Image.new("RGBA", (CELL[0] * 2 * len(COATS), (CELL[1] + GAP) * len(POSES) - GAP))
for row, pose in enumerate(POSES):
    for col, (kit, coat) in enumerate((kit, coat) for kit in (False, True) for coat in COATS):
        im = cat(coat, kit, *pose)
        assert im.width <= CELL[0] and im.height <= CELL[1], (coat, kit, pose, im.size)
        sheet.alpha_composite(im, (col * CELL[0] + (CELL[0] - im.width) // 2, row * (CELL[1] + GAP) + CELL[1] - im.height))
sheet.save(UI / "portraits.webp", quality=88, method=6)
print(sheet.size, (UI / "portraits.webp").stat().st_size)
